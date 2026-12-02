<script lang="ts">
import { formatSize } from "$features/sftp/format";
import type { ConnectionRecord } from "$lib/ipc";
import { clockTime, fullTime, span } from "$lib/time";
import DayList from "./DayList.svelte";
import { history } from "./history.svelte";

const ENDED: Record<string, string> = {
  user_closed: "Closed by you",
  remote_exited: "The shell ended",
  connection_lost: "Connection lost",
  failed: "Couldn't connect",
  unknown: "Hopr quit",
};

const length = (c: ConnectionRecord) =>
  c.endedAt ? Math.max(0, Date.parse(c.endedAt) - Date.parse(c.startedAt)) : null;

const list = $derived(history.connections);
const total = $derived(list.reduce((sum, c) => sum + (length(c) ?? 0), 0));
const lost = $derived(list.filter((c) => c.endReason === "connection_lost").length);
</script>

{#if list.length}
  <p aria-label="Uptime summary">
    {history.more ? "Last " : ""}{list.length} connection{list.length === 1 ? "" : "s"}, {span(total)} connected{#if lost}, <span class="warn">{lost} dropped</span>{/if}
  </p>
{:else}
  <p class="none">Connections you make show up here.</p>
{/if}

<DayList label="Connections" items={list} at={(c) => c.startedAt} key={(c) => c.id}>
  {#snippet row(c)}
    {@const ms = length(c)}
    <span class="dot" class:warnings={c.endReason === "connection_lost"} class:bad={c.endReason === "failed"} class:open={!c.endedAt}></span>
    <div class="text" data-connection={c.hostLabel}>
      <span class="name">{c.hostLabel}</span>
      <span class="meta">
        {c.endedAt ? (ENDED[c.endReason ?? ""] ?? "Ended") : "Connected now"}{#if ms !== null && ms >= 1000}{` after ${span(ms)}`}{/if}{#if c.bytesIn + c.bytesOut > 0}{` · ↓ ${formatSize(c.bytesIn)} ↑ ${formatSize(c.bytesOut)}`}{/if}
      </span>
    </div>
    <time class="tabular" title={fullTime(c.startedAt)}>{clockTime(c.startedAt)}</time>
    {#if c.hostId && c.endedAt}
      <button type="button" class="btn-ghost" onclick={() => history.connect(c)}>Connect</button>
    {/if}
  {/snippet}
</DayList>

<style>
  .none {
    padding: 32px 0;
    text-align: center;
  }
  .warn {
    color: var(--warning);
  }
  .dot {
    flex-shrink: 0;
    width: 8px;
    height: 8px;
    margin: 0 5px;
    background: var(--border-strong);
    border-radius: 50%;
  }
  .dot.open {
    background: var(--success);
  }
  .dot.warnings {
    background: var(--warning);
  }
  .dot.bad {
    background: var(--danger);
  }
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
    font-size: 14px;
  }
</style>
