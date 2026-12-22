<script lang="ts">
/** Put a key on a server, so it lets you in without a password. */
import { untrack } from "svelte";
import { library } from "$features/hosts/library.svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands } from "$lib/ipc";
import { sink, springIn } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import { focusFirstInvalid } from "$lib/ui/form";
import Modal from "$lib/ui/Modal.svelte";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { keyType } from "./format";

let { hostId: initialHost, keyId: initialKey }: { hostId: string | null; keyId: string | null } =
  $props();

// svelte-ignore state_referenced_locally
let hostId = $state(initialHost ?? "");
// svelte-ignore state_referenced_locally
let keyId = $state(initialKey ?? library.keys[0]?.id ?? "");
let password = $state("");
let useKey = $state(true);
let busy = $state(false);
const hosts = $derived(library.hosts.filter((h) => h.protocol === "ssh"));
let error = $state<string | null>(null);
let done = $state<string | null>(null);
let passwordError = $state<string | null>(null);
let form = $state<HTMLFormElement>();

// A key generated or imported from here is picked straight away.
$effect(() => {
  const added = library.addedKeyId;
  const first = library.keys[0]?.id;
  untrack(() => {
    if (added && library.keys.some((k) => k.id === added)) {
      keyId = added;
      library.addedKeyId = null;
    } else if (!keyId && first) keyId = first;
  });
});

const host = $derived(library.host(hostId));
const key = $derived(library.keys.find((k) => k.id === keyId));
/** A password is asked for only when the host logs in with one and none is saved. */
const needsPassword = $derived(!!host && host.auth === "password" && !host.hasPassword);
const alreadyUses = $derived(!!host && host.auth === "key" && host.keyId === keyId);

/** No key yet: one click makes a good one. */
async function create() {
  busy = true;
  const r = wrap(await commands.keyGenerate("This computer", "ed25519", ""));
  busy = false;
  if (!r.ok) {
    error = r.error.message;
    return;
  }
  await library.refresh();
  keyId = r.data.id;
}

async function deploy(e: SubmitEvent) {
  e.preventDefault();
  if (!host || !key) return;
  passwordError = null;
  if (needsPassword && !password) {
    passwordError = `Enter the password for ${host.username}@${host.hostname} to log in once`;
    return focusFirstInvalid(form);
  }
  busy = true;
  error = null;
  done = null;
  const res = wrap(
    await commands.keyDeploy(host.id, key.id, password || null, useKey && !alreadyUses),
  );
  busy = false;
  password = "";
  if (!res.ok) {
    if (needsPassword && /password|auth/i.test(res.error.message)) {
      passwordError = res.error.message;
      void focusFirstInvalid(form);
    } else error = res.error.message;
    return;
  }
  const what = res.data.added
    ? `${key.label} is on ${host.label} now`
    : `${key.label} was already on ${host.label}`;
  done = res.data.switched ? `${what}. ${host.label} now logs in with this key.` : `${what}.`;
  toast.success(done);
  await library.refresh();
}
</script>

<Modal label="Install key" onclose={() => (library.deploying = null)} layer={56}>
  <form class="dialog" onsubmit={deploy} autocomplete="off" novalidate bind:this={form} in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <header>
      <h2>Install a key on a server</h2>
      <p>After this the server knows your key and lets you in without a password.</p>
    </header>
    <label>
      <span>Key</span>
      {#if library.keys.length}
        <select class="input" bind:value={keyId} aria-label="Key to install">
          {#each library.keys as k (k.id)}<option value={k.id}>{k.label} ({keyType(k.algorithm)})</option>{/each}
        </select>
      {:else}
        <button type="button" class="btn-secondary" disabled={busy} onclick={create}>Create a key for this computer</button>
      {/if}
    </label>
    <label>
      <span>Server</span>
      <select class="input" bind:value={hostId} aria-label="Host to install on" onchange={() => (done = null)}>
        <option value="" disabled>Choose a server</option>
        {#each hosts as h (h.id)}<option value={h.id}>{h.label} ({h.username}@{h.hostname})</option>{/each}
      </select>
    </label>
    {#if needsPassword}
      <label>
        <span>Password for {host?.username}@{host?.hostname}</span>
        <PasswordInput bind:value={password} aria-label="Host password" aria-invalid={!!passwordError} oninput={() => (passwordError = null)} />
        <FieldError message={passwordError} />
        <small>Used to log in this once, not saved.</small>
      </label>
    {/if}
    {#if !alreadyUses}
      <label class="check">
        <input type="checkbox" bind:checked={useKey} /> Log in to {host?.label ?? "it"} with this key from now on
      </label>
    {/if}
    <FieldError message={error} />
    {#if done}<p class="done" role="status">{done}</p>{/if}
    <p class="small">Adds one line to <code>~/.ssh/authorized_keys</code> on the server. Doing it again changes nothing.</p>
    <footer>
      <button type="button" class={done ? "btn-primary" : "btn-ghost"} onclick={() => (library.deploying = null)}>{done ? "Done" : "Cancel"}</button>
      {#if !done}<button type="submit" class="btn-primary" disabled={busy || !host || !key}>{busy ? "Installing…" : "Install key"}</button>{/if}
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
    margin-bottom: 4px;
    font-size: 15px;
    font-weight: 600;
    color: var(--text);
  }
  label:not(.check) {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label > span {
    font-weight: 500;
    color: var(--text);
  }
  small,
  .small {
    font-size: 12px;
  }
  .done {
    color: var(--success);
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
