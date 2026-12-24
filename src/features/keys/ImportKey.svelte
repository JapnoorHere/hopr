<script lang="ts">
/** Bring a private key you already have: choose its file, or paste it. */
import { FileArrowUp } from "phosphor-svelte";
import { wrap } from "$features/vault/vault.svelte";
import { commands } from "$lib/ipc";
import { expand, sink, springIn } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import Modal from "$lib/ui/Modal.svelte";
import PasswordInput from "$lib/ui/PasswordInput.svelte";

interface Props {
  onadded: (label: string, id: string) => void;
  oncancel: () => void;
}

let { onadded, oncancel }: Props = $props();

const MAX = 64 * 1024;

let name = $state("");
let text = $state("");
let file = $state<string | null>(null);
let passphrase = $state("");
let locked = $state(false);
let busy = $state(false);
let errors = $state<FieldErrors<"name" | "text" | "passphrase">>({});
let form = $state<HTMLFormElement>();

async function read(e: Event) {
  const f = (e.currentTarget as HTMLInputElement).files?.[0];
  if (!f) return;
  errors = {};
  if (f.size > MAX) {
    errors.text = "That file is too large to be a private key";
    return;
  }
  text = await f.text();
  file = f.name;
  name ||= f.name;
  locked = false;
  if (/^(ssh|ecdsa)-/.test(text) || f.name.endsWith(".pub"))
    errors.text = "This is the public half. Choose the file of the same name without .pub.";
}

async function save(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!text.trim()) errors.text = "Choose the key's file, or paste the key";
  if (!name.trim()) errors.name = "Give it a name";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  busy = true;
  const r = wrap(await commands.keyImport(name.trim(), text, passphrase || null));
  busy = false;
  if (r.ok) return onadded(name.trim(), r.data.id);
  if (r.error.code === "passphrase_required") {
    locked = true;
    errors.passphrase = passphrase
      ? "That passphrase doesn't open this key"
      : "This key is protected. Enter its passphrase once.";
  } else if (/passphrase/i.test(r.error.message)) errors.passphrase = r.error.message;
  else errors.text = r.error.message;
  await focusFirstInvalid(form);
}
</script>

<Modal label="Import key" onclose={oncancel} layer={55}>
  <form class="dialog" onsubmit={save} novalidate autocomplete="off" bind:this={form} in:springIn={{ y: 10, scale: 0.97 }} out:sink={{ y: 6, scale: 0.98, duration: 120 }}>
    <h2>Import key</h2>
    <label class="file">
      <FileArrowUp size={18} />
      <span>{file ?? "Choose the private key's file"}</span>
      <input type="file" onchange={read} aria-label="Private key file" />
    </label>
    <label>
      <span>{file ? "The key" : "Or paste it"}</span>
      <textarea class="input font-mono" bind:value={text} rows="5" placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" aria-label="Private key" spellcheck="false" aria-invalid={!!errors.text} oninput={() => ((errors.text = undefined), (file = null))}></textarea>
      <FieldError message={errors.text} />
    </label>
    {#if locked}
      <label transition:expand={{ duration: 160 }}>
        <span>Passphrase</span>
        <PasswordInput icon="key" bind:value={passphrase} aria-label="Passphrase" aria-invalid={!!errors.passphrase} oninput={() => (errors.passphrase = undefined)} />
        <FieldError message={errors.passphrase} />
      </label>
    {/if}
    <label>
      <span>Name</span>
      <input class="input" bind:value={name} placeholder="id_ed25519" aria-invalid={!!errors.name} oninput={() => (errors.name = undefined)} />
      <FieldError message={errors.name} />
    </label>
    <p>OpenSSH, PEM and PuTTY (.ppk) keys work, and so do security keys (id_ed25519_sk). Your vault protects the key from now on, so its old passphrase isn't kept.</p>
    <footer>
      <button type="button" class="btn-ghost" onclick={oncancel}>Cancel</button>
      <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Importing…" : "Import key"}</button>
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
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label > span {
    font-weight: 500;
    color: var(--text);
  }
  .file {
    position: relative;
    flex-direction: row;
    gap: 10px;
    align-items: center;
    justify-content: center;
    padding: 16px;
    cursor: pointer;
    border: 1px dashed var(--border-strong);
    border-radius: var(--radius);
  }
  .file:hover {
    background: var(--surface-2);
  }
  .file:focus-within {
    border-color: var(--accent);
  }
  .file input {
    position: absolute;
    inset: 0;
    cursor: pointer;
    opacity: 0;
  }
  textarea {
    font-size: 12px;
  }
  footer {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
</style>
