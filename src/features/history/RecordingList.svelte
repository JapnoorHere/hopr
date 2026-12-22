<script lang="ts">
import { FilmStrip, Trash } from "phosphor-svelte";
import { formatSize } from "$features/sftp/format";
import { sessions } from "$features/terminal/session.svelte";
import { clockTime, fullTime, span } from "$lib/time";
import ConfirmBar from "$lib/ui/ConfirmBar.svelte";
import IconButton from "$lib/ui/IconButton.svelte";
import DayList from "./DayList.svelte";
import { history } from "./history.svelte";

let removing = $state<string | null>(null);
const live = $derived(new Set(sessions.list.flatMap((s) => s.recording ?? [])));
</script>

{#if history.recordings.length === 0}
  <div class="none">
    <p>Record a terminal to watch it again later: choose <b>Record this session</b> in the command palette.</p>
  </div>
{/if}
<p>Only what the terminal shows is recorded. What you type, passwords included, is not.</p>

<DayList label="Recordings" items={history.recordings} at={(r) => r.startedAt} key={(r) => r.name}>
  {#snippet row(r)}
    {#if removing === r.name}
      <div class="ask">
        <ConfirmBar tone="danger" label="Delete recording" confirmLabel="Delete" onconfirm={() => ((removing = null), history.deleteRecording(r.name))} oncancel={() => (removing = null)}>
          Delete this recording of {r.title}?
        </ConfirmBar>
      </div>
    {:else}
      <FilmStrip size={16} />
      <div class="text" data-recording={r.name}>
        <span class="name">{r.title}</span>
        <span class="meta">
          {#if live.has(r.name)}<span class="rec">Recording now</span>{:else}{span(r.duration * 1000)}{/if}{` · ${formatSize(r.size)}`}
        </span>
      </div>
      <time class="tabular" title={fullTime(r.startedAt)}>{clockTime(r.startedAt)}</time>
      <button type="button" class="btn-ghost" aria-label="Replay" onclick={() => (history.replaying = r.name)}>Play</button>
      <IconButton label="Delete recording" size={28} disabled={live.has(r.name)} onclick={() => (removing = r.name)}><Trash size={14} /></IconButton>
    {/if}
  {/snippet}
</DayList>

<style>
  .none {
    padding: 24px 0 0;
  }
  .none b {
    font-weight: 500;
    color: var(--text);
  }
  .ask,
  .text {
    flex: 1;
    min-width: 0;
  }
  .name,
  .meta {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name {
    color: var(--text);
  }
  .meta,
  time {
    font-size: 12px;
  }
  .rec {
    color: var(--danger);
  }
</style>
