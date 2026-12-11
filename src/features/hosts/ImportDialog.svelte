<script lang="ts">
/** Bring servers from another app, in three steps: choose, review, done. */
import { open as pickFile } from "@tauri-apps/plugin-dialog";
import { shell } from "$features/shell/shell.state.svelte";
import { CaretRight, CheckCircle, FileArrowUp, WarningCircle, X } from "$lib/icons";
import { expand, sink, springIn } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import Modal from "$lib/ui/Modal.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import { hostlist } from "./hostlist.svelte";
import {
  Importing,
  outcome,
  SOURCES,
  type SourceInfo,
  sourceName,
  type Twin,
} from "./importing.svelte";

const im = new Importing();
void im.look();

const STEPS = [
  { id: "choose", label: "Choose" },
  { id: "review", label: "Review" },
  { id: "done", label: "Done" },
] as const;
const TWINS = [
  { id: "skip", label: "Skip" },
  { id: "replace", label: "Replace" },
  { id: "both", label: "Keep both" },
] as const satisfies readonly { id: Twin; label: string }[];

const at = $derived(STEPS.findIndex((s) => s.id === im.step));
const rows = $derived(im.preview?.rows ?? []);
const picks = $derived(im.picks.length);
const ticked = $derived(im.chosen.filter(Boolean).length);
const countOf = (s: SourceInfo) => im.found?.find((f) => f.source === s.id)?.count ?? 0;
// What this computer has comes first.
const sources = $derived(
  [...SOURCES].sort((a, b) => Number(countOf(b) > 0) - Number(countOf(a) > 0)),
);

async function choose(s: SourceInfo) {
  if (countOf(s)) return im.open(s.id, null);
  if (s.id === "openssh") return im.open("openssh", null);
  const picked = await pickFile({
    directory: !!s.folder,
    multiple: false,
    title: `Choose ${s.file}`,
  });
  if (typeof picked === "string") await im.open(s.id, picked);
}

function show() {
  const first = im.summary?.created[0];
  if (first) hostlist.select(first, false);
  shell.close();
}

function indeterminate(node: HTMLInputElement, on: boolean) {
  node.indeterminate = on;
  return { update: (v: boolean) => (node.indeterminate = v) };
}
</script>

<Modal label="Bring your servers" onclose={() => shell.close()} layer={45}>
  <div class="dialog" in:springIn={{ y: 14, scale: 0.97 }} out:sink={{ y: 8, scale: 0.98, duration: 140 }}>
    <header>
      <h2>Bring your servers</h2>
      <ol aria-label="Steps">
        {#each STEPS as s, i (s.id)}
          <li class:on={i === at} class:past={i < at} aria-current={i === at ? "step" : undefined}>{s.label}</li>
          {#if i < 2}<li class="sep" aria-hidden="true"><CaretRight size={16} /></li>{/if}
        {/each}
      </ol>
      <IconButton label="Close" shortcut="Esc" size={36} tip="bottom-end" onclick={() => shell.close()}><X size={18} /></IconButton>
    </header>

    <div class="body">
      {#if im.step === "choose"}
        <p class="lead">Where are your servers now? Passwords stay where they are: Hopr asks for them when you first connect.</p>
        <div class="sources">
          {#each sources as s (s.id)}
            {@const n = countOf(s)}
            <div>
            <button type="button" class="source" class:here={n > 0} disabled={im.busy || (s.id === "openssh" && im.found !== null && !n)} onclick={() => choose(s)}>
              <span class="min-w-0 flex-1">
                <span class="name">{s.name}</span>
                <span class="hint">
                  {#if im.found === null}Looking…
                  {:else if n}Found {n} session{n === 1 ? "" : "s"} on this computer
                  {:else if s.id === "openssh"}No {s.file} on this computer
                  {:else}Choose {s.file}{/if}
                </span>
              </span>
              {#if n || s.id === "openssh"}<CaretRight size={18} />{:else}<FileArrowUp size={18} />{/if}
            </button>
            {#if n && s.id !== "openssh"}
              <button type="button" class="other" onclick={() => pickFile({ directory: !!s.folder, title: `Choose ${s.file}` }).then((p) => (typeof p === "string" ? im.open(s.id, p) : undefined))}>
                or choose {s.file}
              </button>
            {/if}
            </div>
          {/each}
        </div>
      {:else if im.step === "review"}
        <p class="lead">
          {rows.length} session{rows.length === 1 ? "" : "s"} from {sourceName(im.source)}.
          {#if im.twins}{im.twins} {im.twins === 1 ? "is" : "are"} saved in Hopr already.{/if}
        </p>
        {#if im.twins}
          <div class="twins" transition:expand>
            <span>Already saved</span>
            <Segmented label="Already saved servers" compact options={TWINS} value={im.twin} onchange={(v) => (im.twin = v)} />
          </div>
        {/if}
        <div class="table">
          <table>
            <thead>
              <tr>
                <th class="tick">
                  <input
                    type="checkbox"
                    aria-label="Choose all"
                    checked={ticked === rows.length}
                    use:indeterminate={ticked > 0 && ticked < rows.length}
                    onchange={(e) => (im.chosen = rows.map(() => e.currentTarget.checked))}
                  />
                </th>
                <th>Name</th><th>Address</th><th>User</th><th>Group</th><th></th>
              </tr>
            </thead>
            <tbody>
              {#each rows as r, i (i)}
                {@const off = !im.chosen[i] || (r.existing && im.twin === "skip")}
                <tr class:off onclick={(e) => { if (!(e.target instanceof HTMLInputElement)) im.chosen[i] = !im.chosen[i]; }}>
                  <td class="tick"><input type="checkbox" bind:checked={im.chosen[i]} aria-label={r.host.label} /></td>
                  <td class="strong">{r.host.label}</td>
                  <td>{r.host.protocol === "ssh" ? "" : `${r.host.protocol} · `}{r.host.hostname}{r.host.protocol === "serial" || r.host.port === 22 ? "" : `:${r.host.port}`}</td>
                  <td>{r.host.username}</td>
                  <td>{r.host.group ?? ""}</td>
                  <td class="mark">
                    {#if r.existing}{im.twin === "skip" ? "Saved, skipped" : im.twin === "replace" ? "Updates yours" : "Adds a second"}
                    {:else if r.host.proxyJump}via {r.host.proxyJump}
                    {:else if r.host.keyFiles.length}With key{/if}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
        {#if im.source === "openssh"}
          <label class="check"><input type="checkbox" bind:checked={im.trust} /> Also trust the servers OpenSSH already knows</label>
        {/if}
        {#if im.preview?.warnings.length}
          <details>
            <summary>{im.preview.warnings.length} left out</summary>
            <ul>{#each im.preview.warnings as w, i (i)}<li>{w}</li>{/each}</ul>
          </details>
        {/if}
      {:else if im.summary}
        <div class="done" role="status">
          <CheckCircle size={48} weight="fill" class="text-success" />
          <h3>{outcome(im.summary)}</h3>
          {#if im.summary.warnings.length}
            <ul>{#each im.summary.warnings as w, i (i)}<li>{w}</li>{/each}</ul>
          {/if}
        </div>
      {/if}
      {#if im.error}
        <p class="error" role="alert" transition:expand={{ duration: 160 }}><WarningCircle size={18} weight="fill" />{im.error}</p>
      {/if}
    </div>

    <footer>
      {#if im.step === "choose"}
        <button type="button" class="btn-ghost" disabled={im.busy} onclick={() => im.trustKnown()}>Only trust servers OpenSSH knows</button>
        <span class="flex-1"></span>
        <button type="button" class="btn-ghost" onclick={() => shell.close()}>Cancel</button>
      {:else if im.step === "review"}
        <button type="button" class="btn-ghost" onclick={() => ((im.step = "choose"), (im.error = null))}>Back</button>
        <span class="flex-1"></span>
        <button type="button" class="btn-primary" disabled={im.busy || !picks} onclick={() => im.apply()}>
          {im.busy ? "Importing…" : `Import ${picks} server${picks === 1 ? "" : "s"}`}
        </button>
      {:else}
        {#if im.summary && (im.summary.created.length || im.summary.replaced)}
          <button type="button" class="btn-ghost" disabled={im.busy} onclick={() => im.undo()}>Undo</button>
        {/if}
        <button type="button" class="btn-ghost" onclick={() => (im.step = "choose")}>Import more</button>
        <span class="flex-1"></span>
        <button type="button" class="btn-primary" onclick={show}>Show servers</button>
      {/if}
    </footer>
  </div>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    width: min(760px, calc(100vw - 32px));
    max-height: min(700px, calc(100vh - 32px));
    overflow: hidden;
    background: var(--surface-3);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-pop);
  }
  header,
  footer {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 8px;
  }
  header {
    padding: 22px 20px 12px 28px;
  }
  footer {
    padding: 14px 24px 20px;
  }
  h2 {
    flex: 1;
    font-size: 24px;
    font-weight: 400;
  }
  ol {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-right: 8px;
    font-size: 14px;
    color: var(--text-faint);
  }
  ol .on {
    font-weight: 400;
    color: var(--text);
  }
  ol .past {
    color: var(--text-muted);
  }
  .body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 16px;
    min-height: 0;
    padding: 0 28px 16px;
    overflow-y: auto;
  }
  .lead {
    color: var(--text-muted);
  }
  .sources {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
    grid-auto-rows: 1fr;
    gap: 8px;
  }
  .source {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    height: 100%;
    min-height: 72px;
    padding: 12px 18px;
    color: var(--text-muted);
    text-align: left;
    border-radius: 16px;
    box-shadow: inset 0 0 0 1px var(--border-strong);
    transition:
      background var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-fast) var(--ease-out);
  }
  .source:hover:not(:disabled) {
    background: var(--surface-4);
  }
  .source.here {
    color: var(--tonal-fg);
    background: var(--tonal);
    box-shadow: none;
  }
  .source.here:hover {
    background: color-mix(in oklab, var(--accent) 12%, var(--tonal));
  }
  .source:disabled {
    opacity: 0.55;
  }
  .name,
  .hint {
    display: block;
  }
  .name,
  .strong {
    font-weight: 400;
    color: var(--text);
  }
  .here .name {
    color: inherit;
  }
  .hint {
    font-size: 14px;
  }
  .other {
    margin: 6px 0 0 18px;
    font-size: 14px;
    color: var(--accent);
  }
  .other:hover {
    text-decoration: underline;
  }
  .twins {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .table {
    min-height: 160px;
    overflow: auto;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 8px 12px;
    font-size: 14px;
    font-weight: 400;
    color: var(--text-muted);
    text-align: left;
    background: var(--surface-3);
  }
  td {
    max-width: 230px;
    padding: 11px 12px;
    overflow: hidden;
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
    border-top: 1px solid var(--row-line);
  }
  .tick {
    width: 36px;
    padding-right: 0;
  }
  .mark {
    font-size: 14px;
    text-align: right;
  }
  tbody tr:hover {
    background: var(--surface-2);
  }
  tr.off td:not(.tick) {
    opacity: 0.55;
  }
  details,
  ul {
    font-size: 14px;
    color: var(--text-muted);
  }
  ul {
    padding-left: 18px;
    list-style: disc;
  }
  .done {
    display: flex;
    flex-direction: column;
    gap: 14px;
    align-items: center;
    padding: 40px 0 24px;
  }
  h3 {
    font-size: 20px;
    font-weight: 400;
  }
  .error {
    display: flex;
    gap: 8px;
    color: var(--danger);
  }
  .error :global(svg) {
    flex-shrink: 0;
    margin-top: 1px;
  }
</style>
