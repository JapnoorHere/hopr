<script lang="ts">
/**
 * Make a vault: the master password, then its recovery key in the same place. Used on the first
 * run and when something is first saved after "Just give me a terminal".
 */
import { Check, Copy, DownloadSimple } from "phosphor-svelte";
import { saveText } from "$lib/download";
import { appear } from "$lib/motion";
import FieldError from "$lib/ui/FieldError.svelte";
import { type FieldErrors, focusFirstInvalid, hasErrors } from "$lib/ui/form";
import PasswordInput from "$lib/ui/PasswordInput.svelte";
import { toast } from "$lib/ui/toast.svelte";
import { isMasterPasswordTooShort, MIN_MASTER_PASSWORD, strengthMeter } from "./strength";
import { vault } from "./vault.svelte";

interface Props {
  /** The vault is made and its recovery key is safe. */
  ondone: () => void;
  /** Quiet way out, beside the main button. */
  other: { label: string; run: () => void };
}

let { ondone, other }: Props = $props();

let password = $state("");
let confirm = $state("");
let remember = $state(true);
let busy = $state(false);
let errors = $state<FieldErrors<"password" | "confirm" | "form">>({});
let form = $state<HTMLFormElement>();
let key = $state<string | null>(null);
/** The key left this window: copied, saved, or written down by hand. */
let kept = $state<"copied" | "saved" | "written" | null>(null);

async function create(e: SubmitEvent) {
  e.preventDefault();
  errors = {};
  if (!password) errors.password = "Choose a master password";
  else if (isMasterPasswordTooShort(password))
    errors.password = `Use at least ${MIN_MASTER_PASSWORD} characters`;
  else if (!confirm) errors.confirm = "Type the password again to confirm it";
  else if (password !== confirm) errors.confirm = "The passwords don't match";
  if (hasErrors(errors)) return focusFirstInvalid(form);
  busy = true;
  const res = await vault.create(password, remember);
  busy = false;
  if (!res.ok) {
    errors = { form: res.error.message };
    return;
  }
  password = "";
  confirm = "";
  key = res.data;
}

async function copy() {
  if (!key) return;
  await navigator.clipboard.writeText(key);
  kept = "copied";
  toast.success("Recovery key copied");
}

function save() {
  if (!key) return;
  saveText(
    "hopr-recovery-key.txt",
    `Hopr recovery key\n\n${key}\n\nIt opens your vault if you forget the master password. Keep it somewhere safe,\nnot only on this computer.\n`,
  );
  kept = "saved";
}

function done() {
  key = null;
  ondone();
}
</script>

{#if key}
  <div class="stack" in:appear={{ y: 8, duration: 260 }}>
    <div>
      <h2>Keep your recovery key</h2>
      <p>If you forget the password, this key is the only way back in. Nobody can make you a new one.</p>
    </div>
    <code class="select-text" data-testid="recovery-key">{key}</code>
    <div class="row">
      <button type="button" class="btn-secondary" onclick={save}>
        {#if kept === "saved"}<Check size={14} /> Saved{:else}<DownloadSimple size={14} /> Save to a file{/if}
      </button>
      <button type="button" class="btn-secondary" onclick={copy}>
        {#if kept === "copied"}<Check size={14} /> Copied{:else}<Copy size={14} /> Copy{/if}
      </button>
    </div>
    <div class="row end">
      {#if !kept}<button type="button" class="btn-ghost" onclick={() => (kept = "written")}>I wrote it down</button>{/if}
      <button type="button" class="btn-primary" disabled={!kept} onclick={done}>Continue</button>
    </div>
  </div>
{:else}
  <form class="stack" onsubmit={create} novalidate bind:this={form}>
    <label class="field">
      <span>Master password</span>
      <PasswordInput bind:value={password} aria-label="Master password" autocomplete="new-password" autofocus aria-invalid={!!errors.password} oninput={() => (errors.password = undefined)} meter={strengthMeter(password)} />
      <FieldError message={errors.password} />
    </label>
    <label class="field">
      <span>Again</span>
      <PasswordInput bind:value={confirm} aria-label="Confirm master password" autocomplete="new-password" aria-invalid={!!errors.confirm} oninput={() => (errors.confirm = undefined)} matches={confirm === password} />
      <FieldError message={errors.confirm} />
    </label>
    <label class="check"><input type="checkbox" bind:checked={remember} /> Remember on this computer</label>
    <FieldError message={errors.form} />
    <div class="row end">
      <button type="button" class="btn-ghost" disabled={busy} onclick={other.run}>{other.label}</button>
      <button type="submit" class="btn-primary" disabled={busy}>{busy ? "Making your vault…" : "Create vault"}</button>
    </div>
  </form>
{/if}

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .field span {
    font-size: 13px;
    color: var(--text);
  }
  h2 {
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
  }
  p {
    margin-top: 4px;
    font-size: 13px;
    line-height: 1.5;
    color: var(--text-muted);
  }
  code {
    padding: 14px 10px;
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.6;
    color: var(--text);
    text-align: center;
    word-break: break-word;
    background: var(--surface-1);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
  }
  .row {
    display: flex;
    gap: 8px;
  }
  .end {
    justify-content: flex-end;
    margin-top: 6px;
  }
</style>
