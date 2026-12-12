<script lang="ts">
/** What happened, newest first, in sentences. Filter, search, save as a file. */
import { onMount } from "svelte";
import { saveText } from "$lib/download";
import { type AuditEvent, commands, inTauri } from "$lib/ipc";
import { ago, fullTime } from "$lib/time";
import {
  AUDIT_FILTERS,
  type AuditFilter,
  auditCsv,
  detail,
  isAlarm,
  matchesFilter,
  sentence,
} from "./audit";

const PAGE = 50;

let events = $state.raw<AuditEvent[]>([]);
let filter = $state<AuditFilter>("all");
let query = $state("");
let limit = $state(PAGE);

onMount(async () => {
  if (!inTauri) return;
  const r = await commands.auditList(2000);
  if (r.status === "ok") events = r.data;
});

const shown = $derived.by(() => {
  const words = query.trim().toLowerCase().split(/\s+/);
  return events.filter((e) => {
    if (!matchesFilter(e, filter)) return false;
    const text = `${sentence(e)} ${e.detail}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
});

function save() {
  saveText(`hopsh-audit-${new Date().toISOString().slice(0, 10)}.csv`, auditCsv(shown), "text/csv");
}
</script>

<div class="bar">
  <input class="input" type="search" bind:value={query} placeholder="Search" aria-label="Filter audit log" spellcheck="false" />
  <select class="input" bind:value={filter} aria-label="Event type">
    {#each AUDIT_FILTERS as f (f.value)}<option value={f.value}>{f.label}</option>{/each}
  </select>
  <button type="button" class="btn-ghost" disabled={!shown.length} onclick={save}>Save CSV</button>
</div>
<table aria-label="Audit events">
  <thead><tr><th>When</th><th>What</th></tr></thead>
  <tbody>
    {#each shown.slice(0, limit) as e (e.id)}
      <tr data-kind={e.kind} class:alarm={isAlarm(e)}>
        <td><time datetime={e.at} title={fullTime(e.at)}>{ago(e.at)}</time></td>
        <td>
          {sentence(e)}
          {#if detail(e)}<span title={e.detail}>{detail(e)}</span>{/if}
        </td>
      </tr>
    {:else}
      <tr><td colspan="2" class="none">{events.length ? "Nothing like that happened." : "Nothing yet."}</td></tr>
    {/each}
  </tbody>
</table>
{#if shown.length > limit}<button type="button" class="btn-ghost" onclick={() => (limit += PAGE * 4)}>Show more ({shown.length - limit})</button>{/if}

<style>
  .bar {
    display: flex;
    gap: 8px;
    margin-bottom: 10px;
  }
  .bar input {
    flex: 1;
  }
  .bar select {
    width: 170px;
  }
  table {
    width: 100%;
    margin-bottom: 8px;
    font-size: 14px;
    table-layout: fixed;
    border-collapse: collapse;
  }
  th {
    padding: 4px 8px;
    font-size: 14px;
    font-weight: 400;
    color: var(--text-muted);
    text-align: left;
  }
  th:first-child {
    width: 120px;
  }
  td {
    padding: 10px 8px;
    vertical-align: top;
    border-top: 1px solid var(--row-line);
  }
  td:first-child {
    color: var(--text-muted);
  }
  td:nth-child(2) {
    color: var(--text);
  }
  td span {
    display: block;
    overflow: hidden;
    font-size: 14px;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .alarm td:nth-child(2) {
    color: var(--danger);
  }
  td.none {
    padding: 28px;
    text-align: center;
  }
</style>
