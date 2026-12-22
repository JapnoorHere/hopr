<script lang="ts">
/** Asked before a snippet runs: its blanks, where it should run, and what will be typed. */
import { tick } from "svelte";
import { sessions } from "$features/terminal/session.svelte";
import { sink, springIn } from "$lib/motion";
import Modal from "$lib/ui/Modal.svelte";
import Segmented from "$lib/ui/Segmented.svelte";
import CommandText from "./CommandText.svelte";
import { type PendingRun, type Place, snippets } from "./snippets.svelte";
import { secretsIn } from "./template";

let { run }: { run: PendingRun } = $props();

let form = $state<HTMLFormElement>();
/** Production is confirmed after the blanks are filled, not by the same Enter. */
let sure = $state(false);

const tab = $derived(run.session && sessions.tabOf(run.session));
const others = $derived(
  tab ? sessions.panesOf(tab).filter((s) => s.state.kind === "ready").length : 0,
);
const places = $derived(
  [
    run.session && { id: "pane" as Place, label: run.session.label },
    others > 1 && { id: "tab" as Place, label: `All ${others} panes` },
    { id: "hosts" as Place, label: "Choose hosts…" },
  ].filter((x) => !!x),
);
const targets = $derived(snippets.panes(run));
const reason = $derived(snippets.reason(run));
const prod = $derived(targets.some((s) => s.environment === "prod"));
const missing = $derived(secretsIn(run.snippet.body).filter((n) => !snippets.secrets.includes(n)));
const confirming = $derived(prod && run.fields.length > 0 && !sure);

$effect(() => {
  void tick().then(() => {
    const first = form?.querySelector<HTMLElement>(".blanks input, .blanks select, [type=submit]");
    first?.focus();
    if (first instanceof HTMLInputElement) first.select();
  });
});

const close = () => (snippets.pending = null);

function submit(e: SubmitEvent) {
  e.preventDefault();
  if (missing.length) return;
  if (confirming) {
    sure = true;
    return;
  }
  void snippets.send(run);
}

const verb = $derived(
  run.place === "hosts"
    ? "Choose hosts"
    : prod && !confirming
      ? "Run on production"
      : run.snippet.runMode === "paste"
        ? "Type it"
        : confirming
          ? "Continue"
          : "Run",
);
</script>

<Modal label="Run snippet" onclose={close} layer={60}>
  <form class="dialog" onsubmit={submit} autocomplete="off" bind:this={form} in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <header>
      <h2>{run.snippet.name}</h2>
      {#if run.snippet.description}<p>{run.snippet.description}</p>{/if}
    </header>

    {#if run.fields.length}
      <div class="blanks">
        {#each run.fields as f (f.key)}
          <label>
            <span>{f.label}</span>
            {#if f.kind === "choice"}
              <select class="input" bind:value={run.values[f.key]} aria-label={f.label} onchange={() => (sure = false)}>
                {#each f.options as o (o)}<option value={o}>{o}</option>{/each}
              </select>
            {:else}
              <input class="input font-mono" bind:value={run.values[f.key]} aria-label={f.label} spellcheck="false" oninput={() => (sure = false)} />
            {/if}
          </label>
        {/each}
      </div>
    {/if}

    {#if places.length > 1}
      <div class="where">
        <span>Run in</span>
        <Segmented label="Run in" options={places} value={run.place} onchange={(p) => ((run.place = p), (sure = false))} />
      </div>
    {:else}
      <p>No terminal is open. Choose the hosts to run it on next.</p>
    {/if}

    <pre aria-label="Command to run"><CommandText body={snippets.textFor(run, targets[0] ?? null)} /></pre>

    {#if missing.length}
      <p class="warn" role="alert">Add the secret {missing.join(", ")} under Snippets, Secrets first.</p>
    {:else if reason && !confirming}
      <p class={prod ? "bad" : ""} role={prod ? "alert" : undefined}>{reason}</p>
    {/if}

    <footer>
      <button type="button" class="btn-ghost" onclick={close}>Cancel</button>
      <button type="submit" class={prod && !confirming ? "btn-danger" : "btn-primary"} disabled={missing.length > 0}>{verb}</button>
    </footer>
  </form>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(460px, calc(100vw - 32px));
    max-height: calc(100vh - 48px);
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
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }
  .blanks {
    display: grid;
    gap: 10px;
  }
  .blanks label,
  .where {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .blanks span,
  .where > span {
    font-weight: 500;
    color: var(--text);
  }
  pre {
    max-height: 180px;
    padding: 10px 12px;
    overflow: auto;
    font-family: var(--font-mono);
    font-size: 12.5px;
    line-height: 1.55;
    color: var(--text);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }
  .bad {
    color: var(--danger);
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
