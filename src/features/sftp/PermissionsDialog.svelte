<script lang="ts">
/** Who may read, write and run a file: tick boxes, or the number for those who know it. */
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import { files } from "./files.svelte";
import { access, modeString, octal, parseOctal } from "./format";
import type { FileRow } from "./rows";

let { row }: { row: FileRow } = $props();

// svelte-ignore state_referenced_locally
let mode = $state(row.mode ?? 0);
// svelte-ignore state_referenced_locally
let text = $state(octal(row.mode ?? 0));
let recursive = $state(false);
const valid = $derived(parseOctal(text) !== null);

const WHO = [
  { who: "Owner", name: () => row.owner, bits: [0o400, 0o200, 0o100] },
  { who: "Group", name: () => row.group, bits: [0o040, 0o020, 0o010] },
  { who: "Others", name: () => null, bits: [0o004, 0o002, 0o001] },
];
const WHAT = $derived(["Read", "Write", row.kind === "dir" ? "Open" : "Run"]);
const PRESETS = $derived(
  row.kind === "dir"
    ? [
        { label: "Private", mode: 0o700 },
        { label: "Everyone can read", mode: 0o755 },
      ]
    : [
        { label: "Private", mode: 0o600 },
        { label: "Everyone can read", mode: 0o644 },
        { label: "Program", mode: 0o755 },
      ],
);

const close = () => (files.permissions = null);

function set(m: number) {
  mode = m;
  text = octal(m);
}

function typed(e: Event) {
  text = (e.currentTarget as HTMLInputElement).value;
  const m = parseOctal(text);
  if (m !== null) mode = m;
}

function onsubmit(e: SubmitEvent) {
  e.preventDefault();
  if (!valid) return;
  const { path } = row;
  const change = { mode, recursive };
  close();
  void files.chmod(path, change.mode, change.recursive);
}
</script>

<Modal label="Permissions" onclose={close} layer={60}>
  <form class="dialog" {onsubmit} novalidate in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <div>
      <h2>Permissions of {row.name}</h2>
      <p>{access(mode)} <span class="mono">{modeString(mode)}</span></p>
    </div>
    <div class="presets">
      {#each PRESETS as p (p.mode)}
        <button type="button" class="preset" class:on={(mode & 0o777) === p.mode} aria-pressed={(mode & 0o777) === p.mode} onclick={() => set((mode & 0o7000) | p.mode)}>{p.label}</button>
      {/each}
    </div>
    <table>
      <thead><tr><th></th>{#each WHAT as w (w)}<th>{w}</th>{/each}</tr></thead>
      <tbody>
        {#each WHO as g (g.who)}
          <tr>
            <th scope="row">{g.who}{#if g.name()}<span class="id">{g.name()}</span>{/if}</th>
            {#each g.bits as bit, i (bit)}
              <td><label><input type="checkbox" checked={(mode & bit) !== 0} onchange={() => set(mode ^ bit)} aria-label="{g.who}: {WHAT[i]}" /></label></td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
    <label class="number">
      <span>As a number</span>
      <input class="input" value={text} oninput={typed} aria-invalid={!valid} spellcheck="false" autocomplete="off" />
    </label>
    {#if row.kind === "dir"}
      <label class="check"><input type="checkbox" bind:checked={recursive} /> Apply inside this folder too</label>
      {#if recursive && !(mode & 0o100)}
        <p class="warn">Without “Open” for the owner, the folders inside can't be opened any more.</p>
      {:else if recursive && mode & 0o111}
        <p>Files inside also become programs that can be run.</p>
      {/if}
    {/if}
    <footer>
      <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
      <button type="submit" class="btn-primary" disabled={!valid || (mode === row.mode && !recursive)}>Apply</button>
    </footer>
  </form>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(420px, calc(100vw - 32px));
    max-height: calc(100vh - 32px);
    padding: 20px;
    overflow-y: auto;
    font-size: 13px;
    color: var(--text-muted);
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-pop);
  }
  h2 {
    margin-bottom: 2px;
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .mono {
    margin-left: 6px;
    font-family: var(--font-mono);
    font-size: 12px;
  }
  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .preset {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
    color: var(--text);
    border: 1px solid var(--border-control);
    border-radius: 999px;
  }
  .preset:hover {
    background: var(--surface-2);
  }
  .preset.on {
    background: color-mix(in oklab, var(--accent) 18%, transparent);
    border-color: var(--accent);
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  th {
    padding: 6px 0;
    font-size: 12px;
    font-weight: 500;
    text-align: center;
  }
  tbody th {
    font-size: 13px;
    color: var(--text);
    text-align: left;
  }
  .id {
    margin-left: 6px;
    font-size: 12px;
    font-weight: 400;
    color: var(--text-muted);
  }
  td {
    text-align: center;
    border-top: 1px solid var(--border);
  }
  tbody th {
    border-top: 1px solid var(--border);
  }
  td label {
    display: grid;
    height: 34px;
    place-items: center;
  }
  .number {
    display: flex;
    gap: 10px;
    align-items: center;
    color: var(--text);
  }
  .number .input {
    width: 84px;
    font-family: var(--font-mono);
  }
  .warn {
    color: var(--warning);
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
