<script lang="ts">
/** A new key: a name is enough. The type matters only for servers that ask for one. */
import { library } from "$features/hosts/library.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands, type KeyAlgorithm } from "$lib/ipc";
import { sink, springIn } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import Modal from "$lib/ui/Modal.svelte";

interface Props {
  onadded: (label: string, id: string) => void;
  oncancel: () => void;
}

let { onadded, oncancel }: Props = $props();

const TYPES: { id: KeyAlgorithm; label: string; hint: string }[] = [
  {
    id: "ed25519",
    label: "Ed25519",
    hint: "Recommended. Small, fast, works on every current server.",
  },
  { id: "ecdsa_p256", label: "ECDSA P-256", hint: "Where a company policy asks for NIST curves." },
  {
    id: "rsa4096",
    label: "RSA 4096",
    hint: "For old servers and devices that know nothing newer.",
  },
  { id: "rsa3072", label: "RSA 3072", hint: "Like RSA 4096, a little faster to log in." },
];

let name = $state(library.keys.length ? "" : "This computer");
let algorithm = $state<KeyAlgorithm>("ed25519");
let comment = $state("");
let error = $state<string | null>(null);
let busy = $state(false);
let input = $state<HTMLInputElement>();
$effect(() => {
  input?.focus();
  input?.select();
});

async function create(e: SubmitEvent) {
  e.preventDefault();
  if (!name.trim()) {
    error = "Give it a name, such as Work laptop";
    return input?.focus();
  }
  busy = true;
  const r = wrap(await commands.keyGenerate(name.trim(), algorithm, comment.trim()));
  busy = false;
  if (r.ok) onadded(name.trim(), r.data.id);
  else error = r.error.message;
}
</script>

<Modal label="Create key" onclose={oncancel} layer={55}>
  <form class="dialog" onsubmit={create} novalidate autocomplete="off" in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <h2>Create key</h2>
    <label>
      <span>Name</span>
      <input class="input" bind:this={input} bind:value={name} placeholder="Work laptop" aria-invalid={!!error} oninput={() => (error = null)} />
      <FieldError message={error} />
    </label>
    <details>
      <summary>Advanced</summary>
      <div class="types" role="radiogroup" aria-label="Type">
        {#each TYPES as t (t.id)}
          <label class="type" class:on={algorithm === t.id}>
            <input type="radio" name="algorithm" value={t.id} bind:group={algorithm} />
            <span><b>{t.label}</b>{t.hint}</span>
          </label>
        {/each}
      </div>
      <label>
        <span>Comment <em>optional, shown at the end of the public key</em></span>
        <input class="input" bind:value={comment} placeholder="me@laptop" aria-label="Comment" />
      </label>
    </details>
    <p>The private key is kept encrypted in your vault and never leaves it.</p>
    <footer>
      <button type="button" class="btn-ghost" onclick={oncancel}>Cancel</button>
      <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Creating…" : "Create key"}</button>
    </footer>
  </form>
</Modal>

<style>
  .dialog {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(440px, calc(100vw - 32px));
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
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label > span {
    font-weight: 500;
    color: var(--text);
  }
  em {
    font-style: normal;
    font-weight: 400;
    color: var(--text-muted);
  }
  summary {
    width: fit-content;
    cursor: pointer;
  }
  summary:hover {
    color: var(--text);
  }
  .types {
    display: grid;
    gap: 2px;
    margin: 10px 0 14px;
  }
  .type {
    flex-direction: row;
    gap: 10px;
    align-items: flex-start;
    padding: 8px 10px;
    cursor: pointer;
    border-radius: var(--radius-sm);
  }
  .type:hover {
    background: var(--surface-2);
  }
  .type.on {
    background: color-mix(in oklab, var(--accent) 12%, transparent);
  }
  .type input {
    margin-top: 3px;
    accent-color: var(--accent);
  }
  .type > span {
    font-weight: 400;
    line-height: 1.45;
    color: var(--text-muted);
  }
  .type b {
    display: block;
    font-weight: 500;
    color: var(--text);
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
