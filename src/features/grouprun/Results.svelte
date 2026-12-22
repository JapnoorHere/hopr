<script lang="ts">
/** What every host answered: a table that opens to the full output, or equal answers together. */
import {
  BracketsCurly,
  CaretDown,
  CaretRight,
  CheckCircle,
  Circle,
  CircleNotch,
  CopySimple,
  MinusCircle,
  Table,
  XCircle,
} from "phosphor-svelte";
import { saveText } from "$lib/download";
import type { GroupRunEvent, HostRunState } from "$lib/ipc";
import { expand } from "$lib/motion";
import ContextItem from "$lib/ui/ContextItem.svelte";
import Menu from "$lib/ui/Menu.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { toCsv, toJson } from "./export";
import { grouprun } from "./grouprun.svelte";
import { answer, compared, lastLine, sameAnswers, seconds, verdict } from "./results";

let { onrerun }: { onrerun: (hosts: string[]) => void } = $props();

const STATES: Record<HostRunState, string> = {
  queued: "Waiting",
  running: "Running",
  ok: "Done",
  failed: "Failed",
  skipped: "Skipped",
};

let saving = $state(false);
let view = $state<"hosts" | "answers">("hosts");
let open = $state<Record<string, boolean>>({});
$effect(() => {
  void grouprun.runId;
  open = {};
});

const rows = $derived(grouprun.results);
const answers = $derived(sameAnswers(rows));
const said = $derived(verdict(answers));
const failed = $derived(rows.filter((r) => r.state === "failed"));

async function copy(text: string) {
  await navigator.clipboard.writeText(text);
  toast.success("Output copied");
}

const stamp = () => new Date().toISOString().slice(0, 19).replaceAll(":", "");
const csv = () => saveText(`hopr-run-${stamp()}.csv`, toCsv(rows), "text/csv");
const json = () =>
  saveText(`hopr-run-${stamp()}.json`, toJson(grouprun.ran, rows), "application/json");

const names = (list: GroupRunEvent[]) => list.map((r) => r.label).join(", ");
</script>

{#snippet icon(state: HostRunState)}
  {#if state === "ok"}<CheckCircle size={16} weight="fill" />
  {:else if state === "failed"}<XCircle size={16} weight="fill" />
  {:else if state === "running"}<span class="spin"><CircleNotch size={16} /></span>
  {:else if state === "skipped"}<MinusCircle size={16} />
  {:else}<Circle size={16} />{/if}
{/snippet}

{#snippet output(text: string, common = text)}
  <div class="output" transition:expand={{ duration: 160 }}>
    {#if text}
      <pre>{#each compared(text, common) as l, i (i)}<span class:differs={l.differs}>{l.line}{"\n"}</span>{/each}</pre>
      <button type="button" class="btn-ghost" onclick={() => copy(text)}><CopySimple size={13} /> Copy</button>
    {:else}<p>It printed nothing.</p>{/if}
  </div>
{/snippet}

<section class="results" aria-label="Answers">
  <header>
    <div class="sum" role="status">
      {#if grouprun.running}{grouprun.done} of {grouprun.ranOn.length} done
      {:else}{failed.length ? `${failed.length} of ${rows.length} failed` : `Done on ${rows.length} host${rows.length === 1 ? "" : "s"}`}{/if}
      {#if said}<button type="button" onclick={() => (view = "answers")}>{said}</button>{/if}
    </div>
    {#if !grouprun.running}
      {#if failed.length && failed.length < rows.length}
        <button type="button" class="btn-secondary" onclick={() => onrerun(failed.map((r) => r.hostId))}>Try the failed {failed.length === 1 ? "one" : failed.length} again</button>
      {/if}
      <Menu label="Save the results" open={saving} onopenchange={(o) => (saving = o)} floating>
        {#snippet trigger(props)}
          <button type="button" class="btn-ghost" {...props}>Save <CaretDown size={12} /></button>
        {/snippet}
        <ContextItem label="As a table (CSV)" icon={Table} onselect={csv} />
        <ContextItem label="As JSON" icon={BracketsCurly} onselect={json} />
      </Menu>
    {/if}
    <div class="views"><Segmented label="Show" options={[{ id: "hosts", label: "By host" }, { id: "answers", label: "By answer" }]} value={view} onchange={(v) => (view = v)} /></div>
  </header>
  <div class="track" class:hidden={!grouprun.running} aria-hidden="true"><i style:transform="scaleX({grouprun.done / Math.max(1, grouprun.ranOn.length)})"></i></div>

  {#if view === "hosts"}
    <table aria-label="Results">
      <thead><tr><th>Host</th><th>State</th><th class="time">Time</th><th>Last line</th></tr></thead>
      <tbody>
        {#each rows as r (r.hostId)}
          {@const ready = r.state === "ok" || r.state === "failed"}
          <tr data-result={r.label} data-state={r.state} class:open={open[r.hostId]} class:ready onclick={() => ready && (open[r.hostId] = !open[r.hostId])}>
            <td>
              <button type="button" disabled={!ready} aria-expanded={!!open[r.hostId]} aria-label="Output of {r.label}" onclick={(e) => (e.stopPropagation(), (open[r.hostId] = !open[r.hostId]))}><CaretRight size={12} /></button>
              <span class="truncate">{r.label}</span>
            </td>
            <td><span class="state {r.state}">{@render icon(r.state)}{STATES[r.state]}{r.exitStatus ? `, exit ${r.exitStatus}` : ""}</span></td>
            <td class="time tabular">{seconds(r.durationMs)}</td>
            <td class="line" class:why={!!r.error}>{lastLine(r)}</td>
          </tr>
          {#if open[r.hostId]}<tr class="full"><td colspan="4">{@render output(answer(r))}</td></tr>{/if}
        {/each}
      </tbody>
    </table>
  {:else}
    <ul aria-label="Equal answers">
      {#each answers as a, i (i)}
        <li>
          <p class="who">
            <span class="state {a.state}">{@render icon(a.state)}</span>
            <b>{a.rows.length} host{a.rows.length === 1 ? "" : "s"}</b>
            <span class="truncate" title={names(a.rows)}>{names(a.rows)}</span>
            {#if a.exit}<span>exit {a.exit}</span>{/if}
          </p>
          {@render output(a.text, i && (answers[0]?.rows.length ?? 0) > 1 ? answers[0]?.text : a.text)}
        </li>
      {:else}<li class="none">No answers yet.</li>{/each}
    </ul>
  {/if}
</section>

<style>
  .results {
    display: flex;
    flex-direction: column;
    font-size: 13px;
    color: var(--text-muted);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    min-height: 32px;
  }
  .sum {
    display: flex;
    flex: 1 1 200px;
    gap: 10px;
    color: var(--text);
  }
  .sum,
  .who span:last-child {
    white-space: nowrap;
  }
  .sum button {
    color: var(--accent);
  }
  .sum button:hover {
    text-decoration: underline;
  }
  .views {
    width: 180px;
  }
  .track {
    height: 2px;
    margin: 8px 0;
    overflow: hidden;
    background: var(--surface-3);
    border-radius: 2px;
  }
  .track.hidden {
    visibility: hidden;
  }
  .track i {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: transform 240ms var(--ease-out);
    transform-origin: left;
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
  }
  th {
    padding: 0 8px 6px;
    font-size: 12px;
    font-weight: 500;
    text-align: left;
  }
  th:nth-child(1) {
    width: 28%;
  }
  th:nth-child(2) {
    width: 130px;
  }
  th.time,
  td.time {
    width: 80px;
    text-align: right;
  }
  td {
    height: 36px;
    padding: 0 8px;
    border-top: 1px solid var(--border);
  }
  td:first-child {
    color: var(--text);
  }
  tr:not(.full) td:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  tr.ready {
    cursor: pointer;
  }
  tr.ready:hover td {
    background: var(--surface-2);
  }
  td button {
    display: inline-grid;
    width: 20px;
    height: 20px;
    margin-right: 4px;
    vertical-align: middle;
    color: var(--text-muted);
    border-radius: 4px;
    transition: transform var(--dur-fast) var(--ease-out);
    place-items: center;
  }
  td button:disabled {
    visibility: hidden;
  }
  tr.open td button {
    transform: rotate(90deg);
  }
  .line {
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .line.why {
    font-family: inherit;
    font-size: 13px;
    color: var(--danger);
  }
  .state {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .state.ok {
    color: var(--success);
  }
  .state.failed {
    color: var(--danger);
  }
  .state.running {
    color: var(--accent);
  }
  .spin {
    display: grid;
    animation: turn 0.9s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(1turn);
    }
  }
  :global(:root[data-motion="reduced"]) .spin {
    animation: none;
  }
  .full td {
    height: auto;
    padding: 0 0 10px 32px;
    border-top: 0;
  }
  .output {
    position: relative;
  }
  .output pre {
    max-height: 320px;
    padding: 10px 12px;
    overflow: auto;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.5;
    color: var(--text);
    white-space: pre-wrap;
    user-select: text;
    background: var(--surface-1);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    overflow-wrap: anywhere;
  }
  .differs {
    background: color-mix(in oklab, var(--warning) 22%, transparent);
  }
  .output button {
    position: absolute;
    top: 6px;
    right: 6px;
    height: 24px;
    font-size: 12px;
    opacity: 0;
  }
  .output:hover button,
  .output button:focus-visible {
    opacity: 1;
  }
  li {
    padding: 10px 0;
    border-top: 1px solid var(--border);
  }
  .who {
    display: flex;
    gap: 8px;
    align-items: center;
    margin-bottom: 6px;
  }
  .who b {
    font-weight: 500;
    color: var(--text);
    white-space: nowrap;
  }
  @container runner (max-width: 760px) {
    th.time,
    td.time {
      display: none;
    }
    th:nth-child(2) {
      width: 110px;
    }
  }
</style>
